// Small helper shared by the logic tests, so every test stays short.

// Makes one backlog item. "dependsOn" is the list of ids of the items that must be built first.
export function item(id, title, storyPoints, dependsOn = []) {
  return { id, title, storyPoints, dependsOn };
}
