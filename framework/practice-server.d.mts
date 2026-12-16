export type Journey = "transfer" | "bill" | "currency";
export function startPractice(): Promise<{
  open(journey: Journey, faulty: boolean): {
    url: string;
    release(): void;
  };
  close(): void;
}>;
