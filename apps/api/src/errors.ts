export interface FieldIssue {
  path: (string | number)[];
  message: string;
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly issues?: FieldIssue[];

  constructor(statusCode: number, code: string, message: string, issues?: FieldIssue[]) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    this.issues = issues;
  }

  static unauthorized(message = "Authentication required"): ApiError {
    return new ApiError(401, "unauthorized", message);
  }

  static forbidden(message = "Not permitted"): ApiError {
    return new ApiError(403, "forbidden", message);
  }

  static notFound(message = "Not found"): ApiError {
    return new ApiError(404, "not_found", message);
  }

  static validation(issues: FieldIssue[], message = "Invalid input"): ApiError {
    return new ApiError(400, "validation_failed", message, issues);
  }
}
