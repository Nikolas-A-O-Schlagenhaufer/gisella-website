<script lang="ts">
  import "./layout.css";
  import favicon from "$lib/assets/favicon.svg";
  import type { LayoutProps } from "./$types";
  import BaseModal from "$lib/components/BaseModal.svelte";
  import { enhance } from "$app/forms";
  import type { SubmitFunction } from "@sveltejs/kit";

  let { data, children }: LayoutProps = $props();
  let new_post_modal: BaseModal | undefined = $state();
  const new_post_modal_id = "new_post_modal";

  const handle_create_post_submit: SubmitFunction = () => {
    return async ({ result, update }) => {
      if (result.type === "success") {
        new_post_modal?.close();
        update();
      }
    };
  };
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
<nav class="flex items-center justify-between p-2">
  <div>
    <a href="/">Website Gisella</a>
    <a href="/train">Detecção de Voz</a>
  </div>
  <div class="flex items-center justify-center gap-1">
    {#if data.user}
      <button
        type="button"
        class="rounded-md bg-cyan-400 px-4 py-2 text-slate-900 shadow-sm hover:cursor-pointer hover:bg-cyan-500"
        onclick={() => new_post_modal?.open()}>Nova Postagem</button
      >
      <span>{data.user.email}</span>
      <form action="/logout" method="post">
        <button type="submit" class="hover:cursor-pointer">Sair</button>
      </form>
    {:else}
      <a href="/signin">Cadastrar</a>
      <a href="/login">Entrar</a>
    {/if}
  </div>
</nav>

{@render children()}

{#if data.user}
  <BaseModal id={new_post_modal_id} title={"Nova Postagem"} bind:this={new_post_modal}>
    <form
      action="?/create_post"
      method="post"
      class="flex w-lg flex-col items-start gap-2 p-2"
      use:enhance={handle_create_post_submit}
    >
      <div class="flex w-full flex-col gap-1">
        <label for="new_post_title_input">Título</label>
        <input
          id="new_post_title_input"
          type="text"
          name="title"
          class="rounded-md px-2 py-1"
          maxlength="255"
          autocomplete="off"
          required
        />
      </div>
      <div class="flex w-full flex-col gap-1">
        <label for="new_post_content_input">Conteúdo</label>
        <textarea
          id="new_post_content_input"
          name="content"
          class="resize-none rounded-md px-2 py-1"
          rows="5"
          required
        ></textarea>
      </div>
      <button
        type="submit"
        class="rounded-md bg-lime-500 px-4 py-2 text-slate-900 shadow-sm hover:cursor-pointer hover:bg-lime-600"
      >
        Entrar
      </button>
    </form>
  </BaseModal>
{/if}
