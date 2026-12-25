import type { APIRoute } from "astro";

import { searchIndexResponse } from "@/lib/presentation/search-index";

export const GET: APIRoute = () => searchIndexResponse("ko");
