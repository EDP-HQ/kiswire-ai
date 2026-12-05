import { adminDirectoryProxy } from "../../admin-directory-proxy";

const proxy = adminDirectoryProxy("factories");

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
