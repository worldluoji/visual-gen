// 浏览器与服务端共享的纯类型/常量；不得引入 node 内置模块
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
