import { HUB_NAME } from "@factory_ai/ui";
import LoginForm from "./login-form";

export const metadata = { title: `Sign in | ${HUB_NAME}` };

export default function Login() {
  return <LoginForm />;
}
