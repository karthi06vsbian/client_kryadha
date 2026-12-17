import { cookies, headers } from "next/headers";
import Entry from "./Entry";

export default async function Page() {
  // A separate API host owns its own cookies. Strict cookies can also be
  // missing on an external link even when the browser has a valid session.
  if (process.env.NEXT_PUBLIC_PROXY_API === "1") {
    const jar = await cookies();
    const site = (await headers()).get("sec-fetch-site");
    if (
      (site === "none" || site === "same-origin" || site === "same-site") &&
      !jar.has("rd_access") &&
      !jar.has("rd_refresh")
    ) {
      return <Entry guest />;
    }
  }
  return <Entry guest={false} />;
}
