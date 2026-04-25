import { DefaultNameProvider, AstNode } from 'langium';
import { isEnumDefinition, isEnumLiteralDefinition } from './generated/ast.js';

export class EvoalNameProvider extends DefaultNameProvider {

    override getName(node: AstNode): string | undefined {
        // For enums, we want the name to be parent.literalname
        if (isEnumLiteralDefinition(node)) {
            const parentEnum = node.$container;
            if (isEnumDefinition(parentEnum) && parentEnum.name && node.name) {
                return `${parentEnum.name}.${node.name}`;
            }
        }
        return super.getName(node);
    }
}