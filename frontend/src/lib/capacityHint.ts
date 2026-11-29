// A plain-English hint for the Project Manager: can the votes fill the sprint capacity with this many picks?
// The votes of all voters are added together, so the hint never blocks anything. It only explains.
export interface CapacityHint {
  kind: 'info' | 'warning';
  text: string;
}

// "1 item" or "3 items"
function itemsText(count: number): string {
  if (count === 1) {
    return `${count} item`;
  }
  return `${count} items`;
}

const NO_AUTOFILL = "Items that get no votes are not added to the sprint, so the team's votes decide what fills it.";

// capacity: story points of the sprint.
// points:   story points of each chosen item.
// picks:    how many items each voter may pick.
// Returns null when there is nothing useful to say yet.
export function capacityHint(capacity: number, points: number[], picks: number): CapacityHint | null {
  const capacityIsUsable = capacity > 0;
  if (!capacityIsUsable || points.length < 2 || !Number.isInteger(picks) || picks < 1) {
    return null;
  }

  // The biggest items first.
  const biggestFirst = [...points].sort((a, b) => b - a);

  let total = 0;
  for (const itemPoints of biggestFirst) {
    total += itemPoints;
  }

  // Case 1: all the chosen items together are smaller than the sprint.
  if (total < capacity) {
    return {
      kind: 'warning',
      text: `The chosen items add up to ${total} points, which is less than the sprint capacity of ${capacity}. The sprint cannot be full. Add more items if you want to use all the capacity.`,
    };
  }

  // How many points can one voter cover with their picks? (The best case: they pick the biggest items.)
  const numberOfPicksUsed = Math.min(picks, biggestFirst.length);
  let reach = 0;
  for (let i = 0; i < numberOfPicksUsed; i++) {
    reach += biggestFirst[i];
  }

  // Case 2: one voter can cover the whole capacity.
  if (reach >= capacity) {
    return {
      kind: 'info',
      text: `Sprint capacity: ${capacity} points. A voter who picks ${itemsText(picks)} can cover the whole capacity. ${NO_AUTOFILL}`,
    };
  }

  // Case 3: one voter cannot cover it. How many picks would they need?
  let picksNeeded = 0;
  let pointsSoFar = 0;
  for (const itemPoints of biggestFirst) {
    pointsSoFar += itemPoints;
    picksNeeded += 1;
    if (pointsSoFar >= capacity) {
      break;
    }
  }

  return {
    kind: 'info',
    text: `Sprint capacity: ${capacity} points. A voter who picks ${itemsText(picks)} can cover at most ${reach} of them. The votes of all voters are added together, so the team can still fill the sprint, but they have to spread their picks over more items. To let one voter cover the whole capacity, allow at least ${picksNeeded} picks. ${NO_AUTOFILL}`,
  };
}
