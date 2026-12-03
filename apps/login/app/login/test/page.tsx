import { HUB_NAME } from "@factory_ai/ui";
import LoginForm from "../login-form";
import { loadFactoryGroups } from "../../factory-groups";

export const metadata = { title: `Test sign-in | ${HUB_NAME}` };

export const dynamic = "force-dynamic";

export default async function TestLogin() {
  return <LoginForm test factoryGroups={await loadFactoryGroups()} />;
}
