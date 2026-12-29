import { cn } from "@/lib/utils";

// Deterministic hue from a string so each product gets a stable placeholder colour.
function hueOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

/**
 * Product thumbnail. Shows the uploaded/URL image when present, otherwise a coloured
 * gradient tile with the product's initials — so the UI always looks complete.
 */
export function ProductImage({
  image,
  name,
  className,
  rounded = "rounded-lg",
}: {
  image?: string;
  name: string;
  className?: string;
  rounded?: string;
}) {
  if (image) {
    return (
      <img
        src={image}
        alt={name}
        loading="lazy"
        className={cn("object-cover", rounded, className)}
      />
    );
  }
  const initials =
    name
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";
  const hue = hueOf(name);
  return (
    <div
      aria-label={name}
      className={cn("grid place-items-center font-semibold text-white/95 select-none", rounded, className)}
      style={{ background: `linear-gradient(135deg, hsl(${hue} 62% 55%), hsl(${(hue + 40) % 360} 60% 45%))` }}
    >
      <span className="text-[0.7em] leading-none">{initials}</span>
    </div>
  );
}
