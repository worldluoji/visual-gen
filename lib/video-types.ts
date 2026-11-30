import type { VideoDuration, VideoResolution } from "./video";

/** 视频弹窗提交参数；服务端与浏览器共享，放在 lib 避免客户端组件反向依赖 */
export interface VideoSubmitRequest {
  prompt: string;
  duration: VideoDuration;
  resolution: VideoResolution;
  /** 空字符串表示不提供尾帧；本地上传为 Data URL，同批图为 /generated/ 路径 */
  lastFrameImage: string;
}
