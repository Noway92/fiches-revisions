import { dessinerIcone } from "@/lib/icone";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return dessinerIcone(64);
}
