/** A lookup failure whose message is written for the user. */
export class FlightLookupError extends Error {
  constructor(
    readonly kind:
      | 'not_found'
      | 'invalid_date'
      | 'unauthorized'
      | 'quota_exceeded'
      | 'rate_limited',
    message: string,
  ) {
    super(message);
    this.name = 'FlightLookupError';
  }
}
