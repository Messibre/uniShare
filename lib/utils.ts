import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Our type sizes. Without this list tailwind-merge reads "text-body-sm" as a
// colour and drops the real text colour beside it.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "display", "title", "h1", "h2", "h3",
            "body-lg", "body-md", "body-sm", "label-md", "label-sm",
          ],
        },
      ],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
