import {
  Contact, File, FileImage, FileSpreadsheet, FileText, FileVideo, KeyRound, Link, Lock,
  MessageSquareText, Presentation, Wifi,
} from "@lucide/vue";
import type { Component } from "vue";
import { noteTypeOf, type NoteType } from "./note";

const NOTE_ICONS: Record<NoteType, Component> = {
  text: MessageSquareText, link: Link, secret: Lock, login: KeyRound, wifi: Wifi, contact: Contact,
};

const ICONS: Array<[RegExp, Component]> = [
  [/\.(jpe?g|png|gif|webp|hei[cf])$/i, FileImage],
  [/\.(mp4|mov|m4v|webm)$/i, FileVideo],
  [/\.(pptx?|key|odp)$/i, Presentation],
  [/\.(xlsx?|csv|ods|numbers)$/i, FileSpreadsheet],
  [/\.(pdf|docx?|txt|pages|odt)$/i, FileText],
];

/** A hint from the name, for the list icon only. The preview reads the file's bytes. */
export function fileIcon(name: string): Component {
  const note = noteTypeOf(name);
  if (note) return NOTE_ICONS[note];
  return ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? File;
}
