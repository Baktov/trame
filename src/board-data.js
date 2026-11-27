/**
 * Données d'une page « schéma » : la scène Excalidraw.
 * - elements : les éléments Excalidraw, y compris ceux supprimés (isDeleted), utiles plus tard
 *   pour fusionner les modifications de plusieurs personnes ;
 * - files : les images (dataURL) référencées par les éléments ;
 * - viewBackgroundColor : la couleur de fond.
 */
export class BoardData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const { ArrayField, ObjectField, StringField } = foundry.data.fields;
    return {
      elements: new ArrayField(new ObjectField()),
      files: new ObjectField(),
      viewBackgroundColor: new StringField({ required: true, blank: false, initial: "#ffffff" }),
    };
  }
}
