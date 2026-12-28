import {render} from '../build.mjs';
export function previewOf(state,selected){
  return render({data:state,id:selected,lang:'zh'});
}
