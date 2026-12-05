import { adminDirectoryProxy } from "../../admin-directory-proxy";

const proxy = adminDirectoryProxy("divisions");

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
