import { Badge } from "@/components/ui/badge";

/** States the overlap as a plain count: these are skills named in the posting. */
export function SkillMatch({
  skills,
  limit = Infinity,
}: {
  skills: { matched: string[]; missing: string[] };
  limit?: number;
}) {
  const listed = skills.matched.length + skills.missing.length;
  if (listed === 0) return null;

  const shown = [
    ...skills.matched.map((name) => ({ name, owned: true })),
    ...skills.missing.map((name) => ({ name, owned: false })),
  ];
  const hidden = shown.length - Math.min(limit, shown.length);

  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">
        You have {skills.matched.length} of the {listed} {listed === 1 ? "skill" : "skills"} found
        in this posting
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {shown.slice(0, limit).map(({ name, owned }) => (
          <li key={name}>
            <Badge variant={owned ? "success" : "muted"}>
              {owned ? <span aria-hidden="true">✓&nbsp;</span> : null}
              {name}
              <span className="sr-only">{owned ? " (you have this)" : " (not in your profile)"}</span>
            </Badge>
          </li>
        ))}
        {hidden > 0 ? (
          <li className="self-center text-xs text-muted-foreground">+{hidden} more</li>
        ) : null}
      </ul>
    </div>
  );
}
