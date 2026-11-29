// Small helpers to write test projects quickly.
import type { BacklogItem } from '../src';

export function item(id: string, storyPoints: number, dependsOn: string[] = [], title = id.toUpperCase()): BacklogItem {
  return { id, title, storyPoints, dependsOn };
}
