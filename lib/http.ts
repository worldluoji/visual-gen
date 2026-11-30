/** request.json() 可返回任意合法 JSON；路由需要对象体时先做此检查 */
export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
