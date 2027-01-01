/** A lookup failure whose message is written for the user. */
export class FlightLookupError extends Error {
  constructor(
    readonly kind: 'not_found' | 'invalid_date' | 'provider_error',
    message: string,
  ) {
    super(message);
    this.name = 'FlightLookupError';
  }
}
