import type { Post } from "$lib/model_types";
import { fail } from "@sveltejs/kit";
import type { Actions } from "./$types";

const POSTS_URL = "http://localhost:8000/api/post";
const CREATE_POST_URL = "http://localhost:8000/api/post";

export async function load() {
  try {
    const response = await fetch(POSTS_URL);
    if (!response.ok) {
      return { posts: [] };
    }
    const data: Array<Post> = await response.json();
    return {
      posts: data
    };
  } catch (error) {
    return { posts: [] };
  }
}

export const actions = {
  create_post: async ({ request, fetch }) => {
    const formData = await request.formData();
    const postData = Object.fromEntries(formData.entries());
    const cookies = request.headers.get("cookie");
    try {
      const response = await fetch(CREATE_POST_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Cookie: cookies || "",
          "Content-Type": "application/json"
        },
        body: JSON.stringify(postData)
      });
      if (!response.ok) {
        switch (response.status) {
          case 422:
            return fail(422, {
              detail: "Dados incorretos. Favor verificar os dados informados e tentar novamente."
            });
          default:
            break;
        }
      }
      return { close_modal: true };
    } catch (e) {}
  }
} satisfies Actions;
