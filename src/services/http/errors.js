export function normalizeError(error) {
  let message = "Une erreur est survenue.";

  if (error.response) {
    const data = error.response.data;
    message =
      data?.error ||
      data?.message ||
      (error.response.status === 403
        ? "Vous n'avez pas le droit de faire cette action."
        : error.response.status === 404
          ? "Élément introuvable."
          : error.response.status >= 500
            ? "Erreur du serveur, réessayez plus tard."
            : message);
  } else if (error.code === "ECONNABORTED") {
    message = "Le serveur met du temps à répondre. Réessayez.";
  } else if (error.request) {
    message = "Pas de connexion au serveur.";
  }

  const err = new Error(message);
  err.status = error.response?.status;
  err.data = error.response?.data;
  return err;
}
