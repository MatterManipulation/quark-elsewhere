/** Something made in small steps. It pauses at each `yield`, so nothing waits on all of it. */
export type Making<T> = Generator<undefined, T>;

export interface Job {
  /** Whether the picture at an hour lacks something without it. */
  needed(hour: number): boolean;
  making: Making<void>;
}

/** Works through `jobs` a few milliseconds at a time, what an hour's picture needs first. A
 * job may count on those before it, if whatever needs it needs them too. */
export function workOf(jobs: readonly Job[]) {
  let left = jobs;
  const lacks = (hour: number) => left.some((job) => job.needed(hour));
  /** Goes on for `most` milliseconds: with what the hour needs, or with the rest of the day
   * once it has that. */
  const work = (hour: number, most: number) => {
    const until = performance.now() + most;
    while (left.length > 0 && performance.now() < until) {
      const job = left.find(({ needed }) => needed(hour)) ?? (left[0] as Job);
      while (performance.now() < until)
        if (job.making.next().done) {
          left = left.filter((other) => other !== job);
          break;
        }
    }
  };
  /** Makes all the hour still needs, at once. */
  const finish = (hour: number) => {
    for (const { making } of left.filter(({ needed }) => needed(hour))) {
      let more = true;
      while (more) more = !making.next().done;
    }
    left = left.filter(({ needed }) => !needed(hour));
  };
  return { lacks, work, finish };
}
