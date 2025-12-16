import { AstNode, AstNodeDescription, DefaultScopeComputation, 
    LangiumDocument, AstUtils,
    LangiumCoreServices} from "langium";
import { isConstantDefinition, isDataDescription, isDataDescriptionModule, isDataTypeDefinition, isDefinitionModule, isEnumDefinition, isEnumLiteralDefinition, isFunctionDefinition, isNamedVariable, isProblemInstance, isTypeDefinition } from './generated/ast.js';

export class EvoalScopeComputation extends DefaultScopeComputation {

    constructor (services:LangiumCoreServices) {
        super(services);
    }
    
    override async computeExports(document: LangiumDocument<AstNode>): Promise<AstNodeDescription[]> {

        const exportedDescriptions: AstNodeDescription[] = [];
        for (const childNode of AstUtils.streamAllContents(document.parseResult.value)) {
            //all possible exported types
            if (isTypeDefinition(childNode)||isConstantDefinition(childNode)|| isFunctionDefinition(childNode)
                    || isDataDescription(childNode) || isProblemInstance(childNode)|| isDataTypeDefinition(childNode) || isEnumDefinition(childNode)
                || isEnumLiteralDefinition(childNode) || isNamedVariable(childNode)) {
                var fullyQualifiedName = this.getQualifiedName(childNode, this.nameProvider.getName(childNode) ?? childNode.name);
                exportedDescriptions.push(this.descriptions.createDescription(childNode, fullyQualifiedName, document));
            }
        }
        return exportedDescriptions;
    }

    /**
     * Build a qualified name for a model node
     */
    private getQualifiedName(node: AstNode, name: string|undefined): string {
        let parent: AstNode | undefined = node.$container;
        while (isEnumDefinition(parent) || isTypeDefinition(parent) || isDefinitionModule(parent) || isDataDescriptionModule(parent)) {
            //if the direct parent is an enum, ignore becuause we already prepended the name
            if (!isEnumDefinition(parent)) {
                // Iteratively prepend the name of the parent namespace
                name = `${parent.name}.${name}`;
            }
            parent = parent.$container;
        }
        return name ?? "";
    }
}
