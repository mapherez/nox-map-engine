import { config } from "zod/v4/core";

// Configure Zod before the core schemas initialise. Neither browser entry needs eval.
config({ jitless: true });
