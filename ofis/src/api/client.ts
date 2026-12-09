import { mockClient } from "./mockClient";
import type { OfficeApi } from "./types";

// Tek giriş noktası: bugün mockClient, yarın tauriClient. Ekranlar yalnız buradan konuşur.
export const client: OfficeApi = mockClient;
