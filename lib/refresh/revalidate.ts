import { storyPath } from "../site";

/** List pages change on every refresh (order, points, the "updated" line). */
export const LIST_PATHS = ["/", "/new", "/best", "/feed.xml"];

/**
 * Paths to revalidate after a refresh. Only the stories that changed: revalidating the whole "/s/[id]" route
 * rebuilt every story page twice an hour and used up the ISR write allowance (issue #42).
 * The share card path has no hash suffix only while app/s/[id] sits under no route group or parallel route.
 */
export function pathsToRevalidate(changedIds: number[]): string[] {
  return [...LIST_PATHS, ...[...new Set(changedIds)].flatMap((id) => [storyPath(id), `${storyPath(id)}/opengraph-image`])];
}
