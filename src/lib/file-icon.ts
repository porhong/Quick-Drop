import { File, FileImage, FileSpreadsheet, FileText, FileVideo, Presentation } from "@lucide/vue";
import type { Component } from "vue";

const ICONS: Array<[RegExp, Component]> = [
  [/\.(jpe?g|png|gif|webp|hei[cf])$/i, FileImage],
  [/\.(mp4|mov|m4v|webm)$/i, FileVideo],
  [/\.(pptx?|key|odp)$/i, Presentation],
  [/\.(xlsx?|csv|ods|numbers)$/i, FileSpreadsheet],
  [/\.(pdf|docx?|txt|pages|odt)$/i, FileText],
];

/** A hint from the name, for the list icon only. The preview reads the file's bytes. */
export function fileIcon(name: string): Component {
  return ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? File;
}
