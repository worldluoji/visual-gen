import { NextResponse } from "next/server";
import { isJsonObject } from "@/lib/http";
import {
  DEFAULT_VIDEO_DURATION,
  DEFAULT_VIDEO_RESOLUTION,
  PENDING_VIDEO_STATUSES,
  createVideoTask,
  queryVideoTask,
  retrieveVideoDownloadUrl,
} from "@/lib/video";
import {
  GENERATED_VIDEO_EXTENSION,
  saveGeneratedFile,
} from "@/lib/storage";
import {
  attachPetActionVideo,
  clearPetActionTask,
  findPet,
  hasPendingAction,
  isPetActionFinalized,
  isPetActionTaskTimedOut,
  localPetFileToDataUrl,
  petMediaFileName,
  readPets,
  setPetActionTask,
} from "@/lib/pets";
import {
  PET_ACTIONS,
  findAction,
} from "@/lib/pet-templates";
import { acquirePetQuota, petUpstreamError, releasePetQuota } from "@/lib/pet-quota";
import { recordUsage } from "@/lib/usage";

// 同一 taskId 的成功轮询只让一个请求下载落盘与计数（并发轮询去重）
const finalizing = new Set<string>();

function actionSeq(actionId: string): number {
  return PET_ACTIONS.findIndex((a) => a.id === actionId) + 1;
}

async function loadPet(id: string) {
  // readPets 在文件损坏时向上抛错，由调用方显式转成 500，不误报 404
  return findPet(await readPets(), id);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是合法 JSON" }, { status: 400 });
  }
  if (!isJsonObject(body)) {
    return NextResponse.json({ error: "请求体必须是 JSON 对象" }, { status: 400 });
  }
  const actionId = String((body as { actionId?: unknown }).actionId ?? "");
  const action = findAction(actionId);
  if (!action) {
    return NextResponse.json({ error: "未知的宠物动作" }, { status: 400 });
  }

  let pet;
  try {
    pet = await loadPet(id);
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取宠物数据失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  if (!pet) {
    return NextResponse.json({ error: "宠物不存在或已被删除" }, { status: 404 });
  }
  if (hasPendingAction(pet, actionId)) {
    return NextResponse.json(
      { error: "该动作正在生成中，请等待完成" },
      { status: 409 },
    );
  }
  const firstFrame = pet.baseImage ?? pet.photos[0]?.url;
  if (!firstFrame) {
    return NextResponse.json({ error: "该宠物没有可用的首帧图片" }, { status: 400 });
  }

  const quota = await acquirePetQuota("videos", 1);
  if (!quota.ok) {
    return NextResponse.json({ error: quota.message }, { status: quota.status });
  }

  try {
    const firstFrameImage = await localPetFileToDataUrl(firstFrame);
    const taskId = await createVideoTask(
      {
        prompt: action.prompt,
        duration: DEFAULT_VIDEO_DURATION,
        resolution: DEFAULT_VIDEO_RESOLUTION,
        firstFrameImage,
      },
      quota.apiKey,
    );
    const attached = await setPetActionTask(id, actionId, taskId, Date.now());
    if (!attached) {
      console.warn(`宠物视频任务已创建但未能写入状态: ${id}/${actionId}`);
    }
    return NextResponse.json({ taskId, actionId });
  } catch (err) {
    const { message, status } = petUpstreamError(err, "创建视频任务失败");
    return NextResponse.json({ error: message }, { status });
  } finally {
    releasePetQuota();
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const actionId = new URL(request.url).searchParams.get("actionId") ?? "";
  const action = findAction(actionId);
  if (!action) {
    return NextResponse.json({ error: "未知的宠物动作" }, { status: 400 });
  }
  let pet;
  try {
    pet = await loadPet(id);
  } catch (err) {
    const message = err instanceof Error ? err.message : "读取宠物数据失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  if (!pet) {
    return NextResponse.json({ error: "宠物不存在或已被删除" }, { status: 404 });
  }
  const state = pet.actions.find((a) => a.actionId === actionId);
  if (!state?.pendingTaskId) {
    return NextResponse.json({
      status: state?.videoUrl ? "Success" : state?.error ? "Fail" : "Idle",
      ...(state?.videoUrl ? { videoUrl: state.videoUrl } : {}),
      ...(state?.error ? { error: state.error } : {}),
    });
  }

  const taskId = state.pendingTaskId;

  // 上游任务可能永久卡在 Processing；超时后清除任务，使用户能重试而非永久锁死
  if (isPetActionTaskTimedOut(state)) {
    await clearPetActionTask(id, actionId, undefined, "视频生成超时，请重试");
    return NextResponse.json({ status: "Fail", error: "视频生成超时，请重试" });
  }

  // 并发轮询去重：同一 taskId 只让一个请求执行下载与计数
  if (finalizing.has(taskId)) {
    return NextResponse.json({ status: "Processing" });
  }

  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "服务端未配置 MINIMAX_API_KEY，请在 .env.local 中填写" },
      { status: 500 },
    );
  }

  finalizing.add(taskId);
  try {
    const result = await queryVideoTask(taskId, apiKey);
    if (PENDING_VIDEO_STATUSES.includes(result.status)) {
      return NextResponse.json({ status: result.status });
    }
    if (result.status === "Fail") {
      await clearPetActionTask(id, actionId, undefined, "视频生成失败，请重试");
      return NextResponse.json({ status: "Fail", error: "视频生成失败，请重试" });
    }

    // 幂等：并发轮询或重试可能已先完成落盘，重读状态避免重复下载与重复计数
    try {
      const freshPet = await loadPet(id);
      const freshState = freshPet?.actions.find((a) => a.actionId === actionId);
      if (freshState && isPetActionFinalized(freshState)) {
        return NextResponse.json({
          status: "Success",
          videoUrl: freshState.videoUrl,
        });
      }
    } catch (err) {
      console.warn("宠物视频幂等检查读取状态失败", err);
    }

    const downloadUrl = await retrieveVideoDownloadUrl(result.fileId!, apiKey);
    const fileName = petMediaFileName(
      id,
      "action",
      actionSeq(actionId),
      GENERATED_VIDEO_EXTENSION,
    );
    const saved = await saveGeneratedFile(downloadUrl, fileName);
    if (!saved) {
      return NextResponse.json({ error: "视频下载失败，请重试" }, { status: 502 });
    }
    const videoUrl = `/generated/${fileName}`;
    const attached = await attachPetActionVideo(id, actionId, videoUrl);
    if (attached) {
      await recordUsage("videos", 1);
    }
    return NextResponse.json({ status: "Success", videoUrl });
  } catch (err) {
    const { message, status } = petUpstreamError(err, "查询视频任务失败");
    return NextResponse.json({ error: message }, { status });
  } finally {
    finalizing.delete(taskId);
  }
}
