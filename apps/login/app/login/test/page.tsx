import { HUB_NAME } from "@factory_ai/ui";
import LoginForm from "../login-form";

export const metadata = { title: `Test sign-in | ${HUB_NAME}` };

export default function TestLogin() {
  return <LoginForm test />;
}
