/** An error the API returned: shown as "message (CODE: 1234)" */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function formatError(e: unknown): string {
  if (!e) return "Something went wrong.";
  if (e instanceof ApiError) return e.code ? `${e.message} (CODE: ${e.code})` : e.message;
  return e instanceof Error ? e.message : String(e);
}
