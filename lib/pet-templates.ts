// 宠物 AI 分身的模板单一事实来源：职业卡 + 表情包 + 动作视频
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

export function findProfession(id: string): PetProfession | undefined {
  return PET_PROFESSIONS.find((p) => p.id === id);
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

export function memeCaption(petName: string, professionName: string): string {
  return `${petName} · ${professionName}`;
}
