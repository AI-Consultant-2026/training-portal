import { createPacer } from "../../src/utils/sendPacer";

function fakeClock() {
  let time = 1_000;
  return {
    now: () => time,
    advance: (ms: number) => { time += ms; },
    sleep: jest.fn(async (_ms: number) => undefined),
  };
}

describe("createPacer", () => {
  it("lets the first email go straight away", async () => {
    const c = fakeClock();
    await createPacer(45_000, c.now, c.sleep)();
    expect(c.sleep).not.toHaveBeenCalled();
  });

  it("gives simultaneous callers (e.g. two campaigns) separate slots", async () => {
    const c = fakeClock();
    const wait = createPacer(45_000, c.now, c.sleep);
    await Promise.all([wait(), wait(), wait()]);
    expect(c.sleep.mock.calls.map(([ms]) => ms)).toEqual([45_000, 90_000]);
  });

  it("only waits for the remainder of the interval, and not at all after a quiet spell", async () => {
    const c = fakeClock();
    const wait = createPacer(45_000, c.now, c.sleep);
    await wait();
    c.advance(10_000);
    await wait();
    expect(c.sleep).toHaveBeenLastCalledWith(35_000);
    c.advance(135_000);
    await wait();
    expect(c.sleep).toHaveBeenCalledTimes(1);
  });
});
