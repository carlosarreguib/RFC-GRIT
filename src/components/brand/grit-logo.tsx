import Image from "next/image";
import { cn } from "@/lib/utils";
import logo from "@/assets/brand/grit-logo.png";
import mark from "@/assets/brand/grit-mark.png";

/**
 * Official GRIT logo (symbol + "GRIT" + tagline), taken from the corporate logo file with a
 * transparent background. Always shown whole and never recoloured (docs/BRAND.md).
 */
export function GritLogo({ className }: { className?: string }) {
  return (
    <Image
      src={logo}
      alt="GRIT – gases research innovation & technology"
      loading="eager"
      className={cn("h-auto select-none", className)}
    />
  );
}

/** The circular symbol alone, for small spaces (mobile header). Decorative: the name goes beside it. */
export function GritMark({ className }: { className?: string }) {
  return (
    <Image src={mark} alt="" aria-hidden loading="eager" className={cn("select-none", className)} />
  );
}
