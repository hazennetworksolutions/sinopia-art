import { inspectText } from "@/chain/sanitize";

/** Chain-supplied text: rendered escaped, with disguising characters removed and flagged. */
export function SafeText({ value, className }: { value: string; className?: string }) {
  const { text, suspicious } = inspectText(value);
  return (
    <span className={className}>
      {text}
      {suspicious && (
        <span className="pill ml-2 border-danger/50 text-danger" title="Hidden direction or control characters were removed from this text.">
          altered text
        </span>
      )}
    </span>
  );
}
