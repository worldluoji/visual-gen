import { NextResponse } from "next/server";
import { deleteGroup } from "@/lib/pet-groups";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const ok = await deleteGroup(id);
    if (!ok) {
      return NextResponse.json({ error: "合照不存在或已被删除" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "删除合照失败";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
