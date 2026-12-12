import type { MarkdownSegment } from "@/lib/markdown";
import MermaidBlock from "./MermaidBlock";
import SchemaCard from "./SchemaCard";

interface MarkdownSegmentsViewProps {
  segments: MarkdownSegment[];
  className?: string;
  horsLigne?: boolean;
}

export default function MarkdownSegmentsView({
  segments,
  className = "",
  horsLigne = false,
}: MarkdownSegmentsViewProps) {
  return (
    <div className={className}>
      {segments.map((segment, index) => {
        if (segment.type === "mermaid") {
          return (
            <MermaidBlock
              key={`mermaid-${index}`}
              code={segment.code}
              horsLigne={horsLigne}
            />
          );
        }
        if (segment.type === "schema") {
          return (
            <SchemaCard
              key={`schema-${segment.slug}-${index}`}
              slug={segment.slug}
              label={segment.label}
              horsLigne={horsLigne}
            />
          );
        }
        return (
          <div
            key={`html-${index}`}
            className="fiche-prose"
            dangerouslySetInnerHTML={{ __html: segment.html }}
          />
        );
      })}
    </div>
  );
}
