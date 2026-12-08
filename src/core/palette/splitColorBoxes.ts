/**
 * Partitions occupied histogram bins by repeatedly splitting the most variable box
 * at the weighted mean of its selected channel.
 * @param keys - Occupied histogram bins, partitioned in place
 * @param size - Number of occupied bins
 * @param counts - Sample count per bin
 * @param sums - Sample sums per channel and bin
 * @param capacity - Maximum number of output boxes
 * @param measure - Computes a box's statistics over a range of the key array
 * @returns The partitions and their measurements
 */
export function splitColorBoxes<
  Box extends {
    start: number
    end: number
    axis: number
    mean: number
    variance: number
  },
>(
  keys: Uint16Array,
  size: number,
  counts: Float64Array,
  sums: readonly Float64Array[],
  capacity: number,
  measure: (start: number, end: number) => Box,
): Box[] {
  const boxes = [measure(0, size)]

  while (boxes.length < capacity) {
    let splitIndex = 0

    for (let index = 1; index < boxes.length; index++) {
      if (boxes[index]!.variance > boxes[splitIndex]!.variance) {
        splitIndex = index
      }
    }

    const box = boxes[splitIndex]!

    if (box.variance === 0) {
      break
    }

    const channel = sums[box.axis]!
    let boundary = box.start

    for (let index = box.start; index < box.end; index++) {
      const key = keys[index]!

      if (channel[key]! < box.mean * counts[key]!) {
        keys[index] = keys[boundary]!
        keys[boundary++] = key
      }
    }

    if (boundary === box.start || boundary === box.end) {
      box.variance = 0
      continue
    }

    boxes[splitIndex] = measure(box.start, boundary)
    boxes.push(measure(boundary, box.end))
  }

  return boxes
}
