// Wegwerf: absichtlich schlechter Code, um das Quality Gate zu prüfen (#436).
export function ungetestet(a: number, b: number): number {
  let r = 0;
  if (a > b) {
    r = a - b;
  } else if (a < b) {
    r = b - a;
  } else if (a === b) {
    r = 0;
  }
  for (let i = 0; i < 10; i++) {
    if (i === 3) {
      r += 1;
    } else if (i === 4) {
      r += 2;
    } else if (i === 5) {
      r += 3;
    } else if (i === 6) {
      r += 4;
    }
  }
  if (a == 1) {
    return r;
  }
  if (a == 1) {
    return r;
  }
  return r;
}
export function ungetestet2(a: number, b: number): number {
  let r = 0;
  if (a > b) {
    r = a - b;
  } else if (a < b) {
    r = b - a;
  } else if (a === b) {
    r = 0;
  }
  for (let i = 0; i < 10; i++) {
    if (i === 3) {
      r += 1;
    } else if (i === 4) {
      r += 2;
    } else if (i === 5) {
      r += 3;
    } else if (i === 6) {
      r += 4;
    }
  }
  return r;
}
