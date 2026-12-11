export function Provenance({ model, read, at }: { model: string | null; read: number | null; at: Date }) {
  return (
    <p className="mono muted" style={{ margin: "12px 0 0", fontSize: 12 }}>
      Written by {model ?? "an AI model"}{read !== null ? ` from ${read} comments` : ""} · {at.toISOString().slice(0, 16).replace("T", " ")} UTC · can be wrong
    </p>
  );
}
