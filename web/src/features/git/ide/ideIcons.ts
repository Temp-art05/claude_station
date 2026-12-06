/// <reference types="vite/client" />
/**
 * Android Studio's own "expui" dark icons (see icons/NOTICE.md), picked by file
 * name the way the IDE's Project view picks them. Vite turns each SVG into a URL.
 */
const urls = import.meta.glob<string>("./icons/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

export function ideIcon(name: string): string {
  return urls[`./icons/${name}.svg`] ?? urls["./icons/ft-unknown.svg"]!;
}

const BY_EXT: Record<string, string> = {
  kt: "ft-kotlin",
  kts: "ft-kotlin",
  java: "ft-java",
  gradle: "ft-gradle",
  xml: "ft-xml",
  json: "ft-json",
  yml: "ft-yaml",
  yaml: "ft-yaml",
  properties: "ft-properties",
  md: "ft-markdown",
  mdx: "ft-markdown",
  png: "ft-image",
  jpg: "ft-image",
  jpeg: "ft-image",
  gif: "ft-image",
  webp: "ft-image",
  avif: "ft-image",
  bmp: "ft-image",
  ico: "ft-image",
  svg: "ft-image",
  sh: "ft-shell",
  zsh: "ft-shell",
  bash: "ft-shell",
  bat: "ft-shell",
  cmd: "ft-shell",
  html: "ft-html",
  htm: "ft-html",
  css: "ft-css",
  scss: "ft-css",
  js: "ft-javaScript",
  jsx: "ft-javaScript",
  mjs: "ft-javaScript",
  cjs: "ft-javaScript",
  ts: "ft-javaScript",
  tsx: "ft-javaScript",
  zip: "ft-archive",
  jar: "ft-archive",
  aar: "ft-archive",
  apk: "ft-archive",
  aab: "ft-archive",
  ipa: "ft-archive",
  toml: "ft-config",
  pro: "ft-config",
  cfg: "ft-config",
  conf: "ft-config",
  ini: "ft-config",
  editorconfig: "ft-config",
  lock: "ft-config",
  csv: "ft-csv",
  ttf: "ft-font",
  otf: "ft-font",
  woff: "ft-font",
  woff2: "ft-font",
  patch: "ft-patch",
  diff: "ft-patch",
  txt: "ft-text",
  log: "ft-text",
};

export function fileIconName(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (name === "AndroidManifest.xml") return "ft-manifest";
  if (name.endsWith(".gradle.kts")) return "ft-kotlinGradle";
  if (name === "gradlew" || name === "gradlew.bat") return "ft-shell";
  if (name === "Dockerfile" || name === "Makefile") return "ft-config";
  if (/^\.(git|docker|npm|eslint|prettier)ignore$/.test(name)) return "ft-ignored";
  if (name.startsWith(".env")) return "ft-config";
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return name.startsWith(".") ? "ft-config" : "ft-text";
  return BY_EXT[name.slice(dot + 1).toLowerCase()] ?? "ft-unknown";
}

export const fileIcon = (path: string) => ideIcon(fileIconName(path));

/**
 * Folder icon by role, as the Project view draws it: a Gradle module, a source
 * or test root, `res`, and the excluded build output.
 */
export function folderIconName(path: string, childFiles: string[]): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const parts = path.split("/");
  if (childFiles.some((f) => f === "build.gradle" || f === "build.gradle.kts"))
    return "node-module";
  if (name === "build" || name === ".gradle" || name === "node_modules" || name === "dist")
    return "node-excludeRoot";
  const inSrc = parts.length >= 3 && parts[parts.length - 3] === "src";
  if (inSrc && (name === "java" || name === "kotlin")) {
    const set = parts[parts.length - 2] ?? "";
    return /test/i.test(set) ? "node-testRoot" : "node-sourceRoot";
  }
  if (inSrc && (name === "res" || name === "resources" || name === "assets"))
    return "node-resourcesRoot";
  return "node-folder";
}
