export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, string[] | undefined>,
  ) {
    super(message);
  }
}

export const notFound = (what = "Record") => new ApiError(404, `${what} not found.`);
export const forbidden = (message = "You do not have permission to do that.") => new ApiError(403, message);
export const badRequest = (message: string, details?: Record<string, string[] | undefined>) => new ApiError(400, message, details);
export const conflict = (message: string) => new ApiError(409, message);
