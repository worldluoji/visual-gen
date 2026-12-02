// 宠物 AI 分身的模板单一事实来源：职业卡 + 表情包 + 动作视频
import type { GroupMode } from "./pet-types";

export interface PetProfession {
  id: string;
  name: string;
  cardPrompt: string;
  memePrompt: string;
  style: string;
}

// 统一 3D 卡通风格：跨模板风格一致是「神似」的重要前提
export const PET_STYLE = "3D 卡通";

export const PET_PROFESSIONS: readonly PetProfession[] = [
  {
    id: "football",
    name: "足球运动员",
    cardPrompt:
      "同一只宠物的足球运动员职业写真，身穿球队球衣与球袜，脚踩足球，站在阳光下的绿茵球场，半身构图，眼神坚定，头顶留出少量空白",
    memePrompt:
      "同一只宠物的足球运动员夸张表情包，瞪大眼睛张嘴欢呼，前爪举起，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "scientist",
    name: "科学家",
    cardPrompt:
      "同一只宠物的科学家职业写真，穿白大褂戴护目镜，站在实验室里，身后有烧杯与仪器，半身构图，专注神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的科学家夸张表情包，瞪大眼睛露出震惊表情，前爪扶着护目镜，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "doctor",
    name: "医生",
    cardPrompt:
      "同一只宠物的医生职业写真，穿白大褂挂听诊器，站在明亮诊室里，半身构图，温柔自信，头顶留出少量空白",
    memePrompt:
      "同一只宠物的医生夸张表情包，一脸无奈地扶额，嘴巴张开，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "chef",
    name: "厨师",
    cardPrompt:
      "同一只宠物的厨师职业写真，戴白色厨师帽穿围裙，站在厨房料理台前，手里拿着锅铲，半身构图，得意神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的厨师夸张表情包，张大嘴吧唧嘴，前爪端着盘子，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "astronaut",
    name: "宇航员",
    cardPrompt:
      "同一只宠物的宇航员职业写真，穿白色宇航服戴着透明头盔，漂浮在太空舱外，背后是蓝色地球，半身构图，好奇神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的宇航员夸张表情包，隔着头盔瞪大眼睛呆住，前爪贴在玻璃上，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "detective",
    name: "侦探",
    cardPrompt:
      "同一只宠物的侦探职业写真，戴礼帽穿风衣，手持放大镜，站在复古街角，半身构图，机警神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的侦探夸张表情包，眯眼露出发现线索的狡黠笑容，前爪举着放大镜，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
];

/** 节日主题包：与常规模板同构，独立数组便于 UI 分组筛选与后续插拔 */
export const PET_SEASONAL_PROFESSIONS: readonly PetProfession[] = [
  {
    id: "spring-fortune",
    name: "春节财神",
    cardPrompt:
      "同一只宠物的春节财神职业写真，戴红色财神帽穿锦袍，抱着金元宝，身后有红灯笼与春联，半身构图，笑得合不拢嘴，头顶留出少量空白",
    memePrompt:
      "同一只宠物的春节财神夸张表情包，举着金元宝瞪大眼睛大笑，纯色红背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "christmas",
    name: "圣诞老人",
    cardPrompt:
      "同一只宠物的圣诞老人职业写真，戴红色圣诞帽穿白毛边红衣，背着礼物袋，站在飘雪的圣诞树旁，半身构图，开心神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的圣诞老人夸张表情包，被雪砸到瞪大眼睛张嘴，前爪举着拐杖糖，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "mid-autumn",
    name: "中秋玉兔",
    cardPrompt:
      "同一只宠物的中秋玉兔职业写真，戴着玉兔耳朵装饰，抱着月饼，坐在满月前与桂花树下，半身构图，温柔神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的中秋玉兔夸张表情包，抱着月饼一脸满足地眯眼，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "halloween",
    name: "万圣节南瓜",
    cardPrompt:
      "同一只宠物的万圣节南瓜主题写真，戴着南瓜头饰，身边有糖果桶与小幽灵装饰，暖色夜景，半身构图，调皮神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的万圣节夸张表情包，被小幽灵吓得瞪大眼睛，前爪抱着糖果桶，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "graduation",
    name: "毕业学士",
    cardPrompt:
      "同一只宠物的毕业学士职业写真，戴学士帽穿学位袍，抱着毕业证书，站在校园阶梯前，半身构图，自豪神情，头顶留出少量空白",
    memePrompt:
      "同一只宠物的毕业学士夸张表情包，把学士帽抛起来欢呼，前爪举着证书，纯色背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
  {
    id: "new-year-lion",
    name: "新年舞狮",
    cardPrompt:
      "同一只宠物的新年舞狮主题写真，身披红金舞狮披风，站在锣鼓与彩旗之间，半身构图，精神抖擞，头顶留出少量空白",
    memePrompt:
      "同一只宠物的新年舞狮夸张表情包，举着狮头道具大笑，前爪比着胜利手势，纯色红背景，头部与上半身居中，头顶留出大量空白用于文字",
    style: PET_STYLE,
  },
];

/** 常规模板与节日模板共用的查找入口 */
export function findProfession(id: string): PetProfession | undefined {
  return (
    PET_PROFESSIONS.find((p) => p.id === id) ??
    PET_SEASONAL_PROFESSIONS.find((p) => p.id === id)
  );
}

/** 跨两组模板唯一的媒体序号：常规 1..6，节日 7..12 */
export function professionSeq(id: string): number {
  const coreIndex = PET_PROFESSIONS.findIndex((p) => p.id === id);
  if (coreIndex >= 0) {
    return coreIndex + 1;
  }
  const seasonalIndex = PET_SEASONAL_PROFESSIONS.findIndex((p) => p.id === id);
  return seasonalIndex >= 0 ? PET_PROFESSIONS.length + seasonalIndex + 1 : 1;
}

export interface PetAction {
  id: string;
  name: string;
  prompt: string;
  preload: boolean;
}

export const PET_ACTIONS: readonly PetAction[] = [
  { id: "nod", name: "点头", prompt: "宠物轻轻上下点头，耳朵随动作晃动，毛发自然摆动，镜头固定", preload: true },
  { id: "cute", name: "卖萌", prompt: "宠物歪头卖萌，眼睛眨动，身体微微前倾，镜头固定", preload: true },
  { id: "tantrum", name: "耍赖", prompt: "宠物四脚朝天耍赖打滚，爪子轻轻挥动，镜头固定", preload: false },
  { id: "eating", name: "吃东西", prompt: "宠物低头吃食物，嘴巴咀嚼，尾巴轻摇，镜头固定", preload: false },
  { id: "wave", name: "招手", prompt: "宠物抬起一只前爪对着镜头招手，爪子来回摆动，镜头固定", preload: true },
];

// 建宠物后预生成的动作：点头 / 卖萌 / 招手
export const PRELOAD_ACTIONS: readonly PetAction[] = PET_ACTIONS.filter(
  (a) => a.preload,
);

export function findAction(id: string): PetAction | undefined {
  return PET_ACTIONS.find((a) => a.id === id);
}

export const PET_IDENTITY_ANCHOR =
  "严格保持参考照片中这只宠物本身的毛色、花纹、脸型、耳朵和眼睛特征不变";

export const PET_BASE_PROMPT =
  "同一只宠物的正面标准像，自然光线，纯色浅灰背景，头部与上半身居中，表情自然，头顶留出少量空白";

export function composePetPrompt(description: string): string {
  return `${PET_IDENTITY_ANCHOR}，${description}`;
}

export const PET_CUSTOM_PROMPT_MAX_LENGTH = 500;

/** 自定义模板描述校验：未提供/纯空白视为沿用模板，非法类型或超长显式拒绝 */
export function validateCustomPetPrompt(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") {
    return null;
  }
  if (typeof raw !== "string") {
    return "自定义描述必须是字符串";
  }
  if (raw.trim() === "") {
    return null;
  }
  if (raw.length > PET_CUSTOM_PROMPT_MAX_LENGTH) {
    return `自定义描述最长 ${PET_CUSTOM_PROMPT_MAX_LENGTH} 字符`;
  }
  return null;
}

/** 有自定义描述时前置身份锚定词，否则用模板内置的卡片/表情描述 */
export function selectPetPrompt(
  template: PetProfession,
  variant: "card" | "meme",
  customPrompt?: string,
): string {
  const trimmed = typeof customPrompt === "string" ? customPrompt.trim() : "";
  if (trimmed === "") {
    return variant === "card" ? template.cardPrompt : template.memePrompt;
  }
  // 自定义描述也必须保留构图约束，否则表情包没有头顶留白，叠字会挡住宠物
  const layout =
    variant === "card"
      ? "半身构图，头顶留出少量空白"
      : "头部与上半身居中，头顶留出大量空白用于文字";
  return composePetPrompt(
    `${trimmed.slice(0, PET_CUSTOM_PROMPT_MAX_LENGTH)}，${layout}`,
  );
}

export const PET_GROUP_IDENTITY_ANCHOR =
  "严格保持每张参考照片里各只宠物本身的毛色、花纹、脸型、耳朵和眼睛特征不变，且每只宠物都清晰可辨";

/** 合照 / PK 海报的默认构图描述，均可被用户自定义描述覆盖 */
export const GROUP_MODE_PROMPTS: Record<GroupMode, string> = {
  photo: "多只宠物的欢乐大合照，自然互动，统一 3D 卡通风格，背景简洁明亮，每只宠物都完整清晰",
  pk: "竞技场对峙构图，宠物左右分区面对面，中间留出大片空白用于 VS 文字，聚光灯效果，统一 3D 卡通风格",
};

export function composeGroupPrompt(description: string): string {
  return `${PET_GROUP_IDENTITY_ANCHOR}，${description}`;
}

export function memeCaption(petName: string, professionName: string): string {
  return `${petName} · ${professionName}`;
}
