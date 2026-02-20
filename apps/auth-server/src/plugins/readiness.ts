/* c8 ignore file */
/** Health/readiness check contract registered by infrastructure plugins. */
export interface ReadinessCheck {
  readonly name: string;
  readonly critical?: boolean;
  check: () => Promise<void>;
}
