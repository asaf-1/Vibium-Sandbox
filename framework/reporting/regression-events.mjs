// Keep the assertion values and status, without scraping colored terminal output.
export default async function* report(events) {
  for await (const { type, data } of events) {
    if (!["test:fail", "test:pass"].includes(type)) continue;
    const error = data.details.error?.cause ?? data.details.error;
    yield JSON.stringify({
      type,
      name: data.name,
      skipped: Boolean(data.skip || data.todo),
      code: error?.code,
      actual: error?.actual,
      expected: error?.expected,
      message: error?.message,
    }) + "\n";
  }
}
