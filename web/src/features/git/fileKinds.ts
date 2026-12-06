import { glyph } from "@/components/ui/icon";

/**
 * What a file is, decided by its name: the glyph and colour the project tree
 * draws for it, and how the preview pane can show it. One table so the tree and
 * the preview never disagree about what counts as an image.
 */
export type PreviewKind = "image" | "pdf" | "video" | "audio" | "text";

export interface FileKind {
  icon: ReturnType<typeof glyph>;
  /** Tailwind text colour for the glyph. */
  tone: string;
  preview: PreviewKind;
}

const CodeIcon = glyph("code");
const DataIcon = glyph("data_object");
const BuildIcon = glyph("build");
const DocIcon = glyph("article");
const ImageIcon = glyph("image");
const PdfIcon = glyph("picture_as_pdf");
const VideoIcon = glyph("movie");
const AudioIcon = glyph("music_note");
const LockIcon = glyph("lock");
const ShellIcon = glyph("terminal");
const ArchiveIcon = glyph("folder_zip");
const GearIcon = glyph("settings");
const KeyIcon = glyph("key");
const TextIcon = glyph("description");

const k = (icon: FileKind["icon"], tone: string, preview: PreviewKind = "text"): FileKind => ({
  icon,
  tone,
  preview,
});

const BY_EXT: Record<string, FileKind> = {
  // Code, each language family its own hue
  kt: k(CodeIcon, "text-[#ff8a3d]"),
  kts: k(BuildIcon, "text-[#ff8a3d]"),
  java: k(CodeIcon, "text-[#ff9f43]"),
  swift: k(CodeIcon, "text-[#ff7a45]"),
  m: k(CodeIcon, "text-[#ff7a45]"),
  h: k(CodeIcon, "text-[#ff7a45]"),
  ts: k(CodeIcon, "text-[#4f9dff]"),
  tsx: k(CodeIcon, "text-[#4fc3ff]"),
  js: k(CodeIcon, "text-[#ffd43b]"),
  jsx: k(CodeIcon, "text-[#4fc3ff]"),
  mjs: k(CodeIcon, "text-[#ffd43b]"),
  cjs: k(CodeIcon, "text-[#ffd43b]"),
  py: k(CodeIcon, "text-[#5fb3ff]"),
  go: k(CodeIcon, "text-[#38d4e8]"),
  rs: k(CodeIcon, "text-[#ff8a65]"),
  dart: k(CodeIcon, "text-[#38c6f4]"),
  css: k(CodeIcon, "text-[#5ea2ff]"),
  scss: k(CodeIcon, "text-[#ff6fae]"),
  html: k(CodeIcon, "text-[#ff7043]"),
  vue: k(CodeIcon, "text-[#41d18c]"),
  sql: k(DataIcon, "text-[#ffb74d]"),
  sh: k(ShellIcon, "text-[#4cd18c]"),
  zsh: k(ShellIcon, "text-[#4cd18c]"),
  bash: k(ShellIcon, "text-[#4cd18c]"),
  bat: k(ShellIcon, "text-[#4cd18c]"),
  // Data & config
  json: k(DataIcon, "text-[#ffc22e]"),
  yaml: k(DataIcon, "text-[#ff8a80]"),
  yml: k(DataIcon, "text-[#ff8a80]"),
  toml: k(DataIcon, "text-[#ff8a80]"),
  xml: k(DataIcon, "text-[#ff9f43]"),
  plist: k(DataIcon, "text-[#bdbdbd]"),
  properties: k(GearIcon, "text-[#bdbdbd]"),
  gradle: k(BuildIcon, "text-[#4cd18c]"),
  pro: k(GearIcon, "text-[#bdbdbd]"),
  env: k(KeyIcon, "text-[#ffc22e]"),
  // Docs
  md: k(DocIcon, "text-[#6fb6ff]"),
  mdx: k(DocIcon, "text-[#6fb6ff]"),
  txt: k(TextIcon, "text-[#bdbdbd]"),
  csv: k(DataIcon, "text-[#4cd18c]"),
  // Media — previewable
  png: k(ImageIcon, "text-[#ff6fae]", "image"),
  jpg: k(ImageIcon, "text-[#ff6fae]", "image"),
  jpeg: k(ImageIcon, "text-[#ff6fae]", "image"),
  gif: k(ImageIcon, "text-[#ff6fae]", "image"),
  webp: k(ImageIcon, "text-[#ff6fae]", "image"),
  avif: k(ImageIcon, "text-[#ff6fae]", "image"),
  bmp: k(ImageIcon, "text-[#ff6fae]", "image"),
  ico: k(ImageIcon, "text-[#ff6fae]", "image"),
  svg: k(ImageIcon, "text-[#ffb74d]", "image"),
  pdf: k(PdfIcon, "text-[#ff5b5b]", "pdf"),
  mp4: k(VideoIcon, "text-[#4fd1c5]", "video"),
  webm: k(VideoIcon, "text-[#4fd1c5]", "video"),
  mov: k(VideoIcon, "text-[#4fd1c5]", "video"),
  m4v: k(VideoIcon, "text-[#4fd1c5]", "video"),
  mp3: k(AudioIcon, "text-[#38d4e8]", "audio"),
  wav: k(AudioIcon, "text-[#38d4e8]", "audio"),
  m4a: k(AudioIcon, "text-[#38d4e8]", "audio"),
  ogg: k(AudioIcon, "text-[#38d4e8]", "audio"),
  aac: k(AudioIcon, "text-[#38d4e8]", "audio"),
  flac: k(AudioIcon, "text-[#38d4e8]", "audio"),
  // Archives & binaries
  zip: k(ArchiveIcon, "text-[#bdbdbd]"),
  jar: k(ArchiveIcon, "text-[#ff9f43]"),
  aab: k(ArchiveIcon, "text-[#4cd18c]"),
  apk: k(ArchiveIcon, "text-[#4cd18c]"),
  ipa: k(ArchiveIcon, "text-[#4f9dff]"),
  lock: k(LockIcon, "text-[#8a8a8a]"),
};

/** Whole-name matches win over the extension: these are about the role, not the format. */
const BY_NAME: Record<string, FileKind> = {
  "package-lock.json": k(LockIcon, "text-[#8a8a8a]"),
  "yarn.lock": k(LockIcon, "text-[#8a8a8a]"),
  "pnpm-lock.yaml": k(LockIcon, "text-[#8a8a8a]"),
  "Podfile.lock": k(LockIcon, "text-[#8a8a8a]"),
  "Package.resolved": k(LockIcon, "text-[#8a8a8a]"),
  gradlew: k(ShellIcon, "text-[#4cd18c]"),
  Makefile: k(BuildIcon, "text-[#ff9f43]"),
  Dockerfile: k(BuildIcon, "text-[#4f9dff]"),
  Podfile: k(BuildIcon, "text-[#ff7a45]"),
  "CLAUDE.md": k(DocIcon, "text-primary"),
  "README.md": k(DocIcon, "text-[#6fb6ff]"),
  LICENSE: k(TextIcon, "text-[#ffc22e]"),
};

const DOTFILE = k(GearIcon, "text-[#8a8a8a]");
const FALLBACK = k(TextIcon, "text-ink-faint");

export function fileKind(path: string): FileKind {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const byName = BY_NAME[name];
  if (byName) return byName;
  if (name.startsWith(".env")) return BY_EXT.env!;
  const dot = name.lastIndexOf(".");
  // ".gitignore" and friends: a leading dot is not an extension.
  if (dot <= 0) return name.startsWith(".") ? DOTFILE : FALLBACK;
  return BY_EXT[name.slice(dot + 1).toLowerCase()] ?? FALLBACK;
}

export const previewKind = (path: string): PreviewKind => fileKind(path).preview;

/** Hidden in the Unix sense: the file, or any folder on its path, starts with a dot. */
export const isHiddenPath = (path: string): boolean =>
  path.split("/").some((part) => part.startsWith("."));
