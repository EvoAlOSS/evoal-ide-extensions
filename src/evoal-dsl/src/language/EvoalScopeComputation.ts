import { AstNode, AstNodeDescription, DefaultScopeComputation, 
    LangiumDocument, AstUtils,
    LangiumCoreServices} from "langium";
import { isConstantDefinition, isDataDescription, isDataTypeDefinition, isDefinitionModule, isFunctionDefinition, isProblemInstance, isTypeDefinition } from './generated/ast.js';

export class EvoalScopeComputation extends DefaultScopeComputation {

    static definitions_path:string = "/Users/laurenpaul/Documents/dfki/evoal-core/evoal/definitions";
    
    //workspace manager could add documents here...
    //private workspaceManager:WorkspaceManager;

    constructor (services:LangiumCoreServices) {
        super(services);
        //this.workspaceManager = services.shared.workspace.WorkspaceManager;
    }
    
    override async computeExports(document: LangiumDocument<AstNode>): Promise<AstNodeDescription[]> {
        const exportedDescriptions: AstNodeDescription[] = [];
        for (const childNode of AstUtils.streamAllContents(document.parseResult.value)) {
            //all possible exported types
            if (isTypeDefinition(childNode)||isConstantDefinition(childNode)|| isFunctionDefinition(childNode)
                    || isDataDescription(childNode) || isProblemInstance(childNode)|| isDataTypeDefinition(childNode)) {
                if (isTypeDefinition(childNode)) {
                    /*for (const attr of childNode.attributes ?? []) {
                        const attrQualifiedName = this.getQualifiedName(attr, attr.name);
                        exportedDescriptions.push(this.descriptions.createDescription(attr, attr.name, document));
                        exportedDescriptions.push(this.descriptions.createDescription(attr, attrQualifiedName, document));
                    }*/
                } if (isDataDescription(childNode) || isDataTypeDefinition(childNode)) {
                }
                var fullyQualifiedName = this.getQualifiedName(childNode, childNode.name);
                exportedDescriptions.push(this.descriptions.createDescription(childNode, childNode.name, document));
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
        while (isTypeDefinition(parent) || isDefinitionModule(parent)) {
            // Iteratively prepend the name of the parent namespace
            name = `${parent.name}.${name}`;
            parent = parent.$container;
        }
        return name ?? "";
    }
}
