// 浏览器与服务端共享的额度常量（纯数据，不含 node 依赖）
export const MAX_IMAGES_PER_DAY = 200;
export const MAX_VIDEOS_PER_DAY = 30;
// 同时打到上游的生成请求数上限，防误触连点（非鉴权，仅防滥用）
export const MAX_CONCURRENT_GENERATIONS = 2;
