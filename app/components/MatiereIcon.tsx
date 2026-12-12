import {
  Atom,
  BookOpen,
  Brain,
  Calculator,
  Code2,
  Compass,
  FileText,
  FlaskConical,
  Globe,
  Landmark,
  Scale,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { IconeMatiere } from "@/lib/types";

const REGISTRE_ICONES: Record<IconeMatiere, LucideIcon> = {
  book: BookOpen,
  calculator: Calculator,
  atom: Atom,
  flask: FlaskConical,
  landmark: Landmark,
  globe: Globe,
  code: Code2,
  brain: Brain,
  scale: Scale,
  "file-text": FileText,
  compass: Compass,
  sparkles: Sparkles,
};

interface MatiereIconProps {
  icone: string;
  className?: string;
}

export default function MatiereIcon({ icone, className = "h-4 w-4" }: MatiereIconProps) {
  const Icone = REGISTRE_ICONES[icone as IconeMatiere] ?? BookOpen;
  return <Icone className={className} aria-hidden="true" />;
}
