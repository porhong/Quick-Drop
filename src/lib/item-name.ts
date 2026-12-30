import { useI18n } from "vue-i18n";
import { noteTypeOf } from "./note";

/** What a list calls an item: a file's own name, or the kind of note in the reader's language. */
export function useItemName() {
  const { t } = useI18n();
  return ({ name }: { name: string }) => {
    const type = noteTypeOf(name);
    return type ? t(`share.types.${type}`) : name;
  };
}
