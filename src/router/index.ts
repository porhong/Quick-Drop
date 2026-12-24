import { createRouter, createWebHistory } from "vue-router";

/** A function, because the history reads the address as soon as it is created. */
export const createAppRouter = () =>
  createRouter({
    history: createWebHistory(),
    routes: [
      { path: "/", component: () => import("../views/PcView.vue") },
      { path: "/join", component: () => import("../views/JoinView.vue") },
      { path: "/:path(.*)*", redirect: "/" },
    ],
  });
