import { DefaultNameProvider, AstNode } from 'langium';
import { isEnumLiteralDefinition } from './generated/ast.js';

export class EvoalNameProvider extends DefaultNameProvider {

    override getName(node: AstNode): string | undefined {
        // For enums, we want the name to be parent.literalname
        if (isEnumLiteralDefinition(node)) {
            const parentEnum = node.$container;
            console.log(`saving enum literal definition name as ${parentEnum.name}.${node.name}`)
            return `${parentEnum.name}.${node.name}`;
        }
        return super.getName(node);
    }
}