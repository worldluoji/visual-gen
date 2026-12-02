// 浏览器与服务端共享的纯类型/常量；不得引入 node 内置模块
/** 本系统生成图片的规范路径（不含视频）；客户端与存储层共用同一口径 */
export const GENERATED_IMAGE_PATH_RE =
  /^\/generated\/(\d+-\d+\.(?:png|jpe?g|webp))$/;

export const PET_PHOTO_MIN = 3;
export const PET_PHOTO_MAX = 5;
export const PET_NAME_MAX_LENGTH = 30;

export interface PetPhoto {
  /** /generated/ 本地路径 */
  url: string;
  /** 前端清晰度评分（拉普拉斯方差） */
  clarity: number;
}

export interface PetCard {
  templateId: string;
  /** 方形职业卡 / 夸张表情版分别生成，允许先有其一 */
  cardUrl?: string;
  memeUrl?: string;
}

export interface PetActionState {
  actionId: string;
  videoUrl?: string;
  pendingTaskId?: string;
  taskStartedAt?: number;
  error?: string;
}

export interface Pet {
  id: string;
  name: string;
  photos: PetPhoto[];
  baseImage?: string;
  cards: PetCard[];
  actions: PetActionState[];
  createdAt: number;
  /** 分享页被浏览次数（每次访问 +1） */
  views?: number;
}

// 多宠物合照 / PK 海报（客户端可安全导入，不含 node 依赖）
export const GROUP_MIN_PETS = 2;
export const GROUP_MAX_PETS = 6;
export const GROUP_PROMPT_MAX_LENGTH = 500;
export const GROUP_MODES = ["photo", "pk"] as const;
export type GroupMode = (typeof GROUP_MODES)[number];

export interface PetGroup {
  id: string;
  createdAt: number;
  petIds: string[];
  mode: GroupMode;
  /** /generated/ 本地路径 */
  imageUrl: string;
  prompt: string;
}

/** 工作台互斥忙碌判断：任一操作进行时，其它会互相覆盖的操作都应禁用 */
export function isPetBusy(flags: {
  busyKey: string;
  batch: boolean;
  managing: boolean;
  addingPhotos: boolean;
}): boolean {
  return (
    flags.busyKey !== "" ||
    flags.batch ||
    flags.managing ||
    flags.addingPhotos
  );
}
