export function record(
  dir: string,
  entry: {
    kind: "clean" | "issue" | "suspected";
    name: string;
    source: string;
    expected?: string;
    actual?: string;
    steps?: string[];
    impact?: string;
    key?: string;
  },
): void;
